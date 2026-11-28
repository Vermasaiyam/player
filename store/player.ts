import { create } from 'zustand';
import { noteSongStarted } from '@/lib/audioAd';
import { createJSONStorage, persist } from 'zustand/middleware';
import { recordOurs } from '@/lib/diagnostics';
import { artistKey, blockReason, isBlockedTrack, nextAllowedIndex, type BlockedSong } from '@/lib/blocked';
import {
  activeArtists, activeSongs, blockRow, emptyBlockedLog, foldBlocked, liftAll, liftRows,
  logFromLegacy, type BlockedLog,
} from '@/lib/blockedSync';
import type { AdItem } from '@/lib/adsConfig';
import type { Account } from '@/lib/auth';
import type { PlayEvent } from '@/lib/insights';
import type { Station } from '@/lib/firebase';
import { track } from '@/lib/firebase';
import { prefetchQueries, resolveQuery, trackQuery } from '@/lib/resolveClient';
import { OWN_TRACK_MAX, addToOwn, newOwnList, removeFromOwn, sameSong, songEntryKey } from '@/lib/ownLists';
import { readSongs } from '@/lib/songIndex';
import { shufflePick as shuffleNext } from '@/lib/shuffle';
import {
  likedSongs,
  mergeSongMaps,
  recentSongs,
  trimSongs,
  type SongEntry,
} from '@/lib/songsMerge';

/**
 * A queue entry. `id` is absent for a Spotify import until that track has been
 * matched to a YouTube video (which happens on demand, as the queue advances);
 * `query` is what to search for, and `missing` marks a track nothing matched.
 */
/**
 * Video stage sizes, smallest first.
 *
 * Size is the ONE thing that genuinely influences the resolution YouTube sends:
 * its player picks a rendition to suit the box it is drawn in.
 * `setPlaybackQuality` is ignored by the embedded player — YouTube deprecated it
 * in 2019, and it is verified here: selecting 144p left the reported quality at
 * 'large'. So this is the real control, and the quality list is a request the
 * player is free to disregard.
 */
export type VideoSize = 'small' | 'medium' | 'large' | 'fill';

export type Track = {
  id?: string;
  title?: string;
  artist?: string;
  query?: string;
  missing?: boolean;
  /** Spotify's id for the track, present only on an import. */
  sid?: string;
  /** That track's own cover, looked up after the list has loaded. */
  art?: string;
  /**
   * How long it runs, in seconds, where the source said so — YouTube's own
   * listing, or the import's metadata. Used to check that the audio resolved
   * for this track is the same recording as the video.
   */
  seconds?: number;
  /**
   * Came from a JioSaavn catalogue search (a home shelf, radio). Its `artist` is
   * a REAL credit — not a YouTube uploader channel — so playback sends it to the
   * matcher and resolves JioSaavn-first, exactly like an import. Without this the
   * track was treated as an exact-YouTube play: the artist was dropped and a
   * strict length match forced, so the catalogue track never resolved and a
   * title-only YouTube fallback played the WRONG recording. See lib/streamQuery.
   */
  saavn?: boolean;
};

// SongEntry, the cross-device song merge and the history/tombstone caps live in
// a store-free module (`lib/songsMerge.ts`) so they can be unit-tested; the store
// wires them to zustand. Re-exported so components importing them from here work.
export { likedSongs, recentSongs, type SongEntry };

/** How many playlists to keep. Beyond this the least recently played goes. */
export const LIBRARY_MAX = 60;

/**
 * The one auto-collected playlist. A song opened on its own — searched, or a
 * link that turns out to hold a single track — used to be saved as its own
 * one-track "playlist", cluttering the library. They all land in "Mixes"
 * instead: one growing, removable playlist. A fixed id so it is a singleton and
 * syncs like any own list.
 */
export const MIXES_ID = 'mehfil:mixes';

/**
 * How much of a virtual queue is written to storage. Enough for the longest
 * queue anyone assembles by hand, and small enough to sit beside the library
 * and the caches without pushing localStorage over its quota.
 */
const PERSIST_TRACK_MAX = 1000;

/**
 * A song sitting on a playlist the listener built. Enough to play it and to
 * draw it, so opening one of these fetches nothing.
 */
export type OwnTrack = {
  /** The video id, once known. Absent for an import entry not yet matched. */
  id?: string;
  title: string;
  artist?: string;
  /** Its own cover, where the source gave one. */
  art?: string;
  /** How long it runs, so the audio picked for it can be checked. */
  seconds?: number;
};

export type SavedList = {
  /** Stable key: a YouTube playlist id, a mix id, or an imported list's URL. */
  list: string;
  /** The title the source gave it. */
  title: string;
  /** What the listener chose to call it. Wins over `title` everywhere. */
  name?: string;
  count: number;
  savedAt: number;
  /** When it was last opened, which is what the list is ordered by. */
  playedAt?: number;
  plays?: number;
  /** Kept at the top on purpose. */
  pinned?: boolean;
  /**
   * How to reopen it. An import is replayed from its URL and a mix from its
   * seed video, so the id alone is not enough for either. `spotify` is the old
   * name for `import`, kept because libraries saved under it are still out
   * there in people's browsers.
   */
  source?: 'youtube' | 'import' | 'spotify' | 'mix' | 'own';
  /** The video a mix was built around. Only on mixes. */
  seed?: string;
  /**
   * The songs themselves — ONLY on a list the listener built (`source: 'own'`).
   * Every other kind is a reference to something that lives elsewhere and is
   * fetched when it opens; this kind IS the songs, which is why they travel
   * with it into storage and into the account.
   */
  tracks?: OwnTrack[];
};

/**
 * `one` repeats the song that is playing; `all` loops the playlist; `off` stops
 * at the end. The button cycles off → all → one → off, which is the order every
 * player people already use puts them in.
 */
export type Repeat = 'off' | 'all' | 'one';

/**
 * 'yt' — the embed owns the queue (a real YouTube playlist drives itself).
 * 'virtual' — we own it: a Spotify import is a list of songs we load one at a
 * time, so advancing, shuffling and repeating are all ours to do.
 */
export type QueueMode = 'yt' | 'virtual';

type State = {
  /**
   * The live player, created on first load. Never persisted. Usually the
   * YouTube IFrame player; when a self-hosted stream is configured and the
   * queue is virtual, an `AudioEngine` that mimics its interface plays real
   * audio instead (see `engine` and lib/audioEngine).
   */
  player: YT.Player | null;
  playerReady: boolean;
  /**
   * Which player is live. 'audio' means a plain `<audio>` element is playing an
   * extracted stream — the only thing that keeps a phone playing with the
   * screen off. 'yt' is the embed. Set when the player is built, never persisted.
   */
  engine: 'yt' | 'audio';
  /** First user gesture happened — browsers only allow audible playback after it. */
  unlocked: boolean;
  /**
   * This browser has successfully played something here before, on some earlier
   * visit. Persisted, unlike `unlocked`, which is only ever true for the
   * session in which the gesture happened.
   *
   * It is what makes a refresh resume ON ITS OWN. Without it a reload cued the
   * track and waited: `unlocked` is false on a fresh page, so we never even
   * ASKED the browser to play. Asking is free — a browser that refuses leaves
   * everything exactly as it was, and the first tap still starts it.
   */
  everPlayed: boolean;

  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;

  /**
   * Browsing home while something plays. A VIEW, not a setting — never
   * persisted, so a reload always lands on whatever is playing.
   */
  homeOpen: boolean;
  /**
   * The song the "add to a playlist" sheet is open for, or null. A view, never
   * persisted — a reload should not reopen a half-finished decision.
   */
  addingSong: OwnTrack | null;
  listId: string | null;
  listTitle: string;
  /**
   * The playlist's own cover, used for songs that have no picture of their own
   * yet — Spotify imports, before each track has been matched to a video.
   */
  listArt: string | null;
  tracks: Track[];
  index: number;
  truncated: boolean;
  mode: QueueMode;
  /**
   * Songs the listener explicitly added via "Add to queue" that haven't played
   * yet — a Spotify-style manual queue. They play right after the current song,
   * and SURVIVE a new context: playing a searched song or opening another
   * playlist re-inserts them after the new song (injectManualQueue), so a
   * prepared queue is never wiped. Runtime-only, never persisted; each is
   * dropped from here as it is reached (recordPlay).
   */
  manualQueue: Track[];
  /** Where a virtual queue came from, so it can be shared and re-opened. */
  sourceUrl: string | null;

  playing: boolean;
  buffering: boolean;
  /** Long buffer / stalled stream — drives the "slow connection" hint. */
  stalled: boolean;
  /**
   * What the listener asked for, as opposed to what the player is doing. The
   * two drift apart constantly (a stalled stream, a mid-roll, a backgrounded
   * tab), and recovery needs to know the difference.
   */
  intent: 'play' | 'pause';
  position: number;
  duration: number;

  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: Repeat;
  /** Theater mode: the embed is shown full-size instead of kept off-screen. */
  videoMode: boolean;

  /**
   * True when the current song was not on JioSaavn and is playing through the
   * YouTube embed instead — which will not continue in the background. Shown as
   * a quiet line under the title (a toast would vanish before it was read).
   * Cleared whenever a new song or list loads.
   */
  backgroundUnavailable: boolean;

  /**
   * Playback rate. Audio and video come from the same element, so they can
   * never drift apart. `rates` is what the player will actually accept — read
   * from it rather than assumed, so the UI can't offer a rate that gets
   * silently ignored.
   */
  rate: number;
  /**
   * The jam this device is in, or null. Transient on purpose: a reload is how
   * somebody leaves a room they no longer want to be in, and silently rejoining
   * one after closing the tab is the wrong default for something everybody else
   * in the room can hear.
   */
  jam: { code: string; host: string; hostName: string; open: boolean } | null;
  /**
   * True only on the device that STARTED this room. Host-ness is the device that
   * created the room, not the account — so two devices on ONE account are host +
   * follower, not two co-hosts fighting over the music (the "same account jam
   * didn't work" bug). Set true when creating, false when joining. Session-only.
   */
  jamHost: boolean;
  jamOpen: boolean;
  /** A code from a `?jam=` link, waiting for the person to accept it. */
  jamInvite: string | null;
  /** Everyone in the room, and everyone asking to be. Host's view. */
  jamMembers: { uid: string; name: string; approved: boolean }[];
  /**
   * The host has let this device in. Until then it is in the room's list and
   * hearing nothing: see the note on JamMember for why a person decides this
   * and not a distance.
   */
  jamApproved: boolean;
  /** A jam code from a `?jam=` link/QR opened while signed out — joined the
   *  moment they sign in (see watchAuth). Session-only. */
  jamPendingJoin: string | null;

  rates: number[];
  /**
   * When the speed was last changed. Transient, and read by the PAUSED handler
   * in lib/actions: the embed reloads the stream at a new rate and goes through
   * PAUSED doing it, which must not be mistaken for the listener pausing.
   */
  rateChangedAt: number;

  /** How large the video stage is drawn in theater mode. */
  videoSize: VideoSize;
  /**
   * The reader's own multiplier on top of whatever their browser or phone is
   * already set to. Every size in the app is in `rem`, so this scales the whole
   * interface together rather than only the text.
   */
  textScale: number;

  library: SavedList[];
  /**
   * Keys of lists the listener explicitly deleted, awaiting removal from the
   * account on the next push. A cap-trim never lands here — only a real delete
   * — so sync can propagate a deletion without ever erasing a list another
   * device still holds.
   */
  deletedLists: string[];
  /** Personal song store: play history + liked songs, keyed by video id. */
  songs: Record<string, SongEntry>;
  /**
   * NEVER PLAY THESE. Songs by video id, artists by name — both kept here (not
   * in their own store) so they persist and re-render with everything else.
   * The rule that reads them is `lib/blocked.ts`; this is only where they live.
   */
  blockedSongs: BlockedSong[];
  blockedArtists: string[];
  /**
   * THE SAME TWO LISTS, WITH THE TIMESTAMPS THAT LET THEM SYNC.
   *
   * `blockedSongs` / `blockedArtists` above are what is blocked RIGHT NOW —
   * what every matcher, list and gate reads, unchanged. This is the ledger
   * behind them: every decision, including the UNBLOCKS, each with a signed
   * timestamp (see lib/blockedSync.ts). The two are set together, always, and
   * the lists are derived from this one.
   *
   * It exists because an unblock has to be able to travel. Without a tombstone
   * the account could only ever learn that something IS blocked, so lifting a
   * block here would be undone by the next sync.
   */
  blockedLog: BlockedLog;
  /**
   * Play events used to build the "On Repeat" recommendations. Warmed with the
   * ACCOUNT's combined, cross-device log when signed in (so the mix reflects all
   * your listening, like the stats do) and merged with this browser's live log
   * at read time. Not persisted — a derived cache re-fetched per session.
   */
  recEvents: PlayEvent[];
  stations: Station[];

  /**
   * The signed-in account, or null for a guest. NEVER persisted here — Firebase
   * owns the session and restores it itself, and a stale copy in our storage
   * would show someone as signed in after their session had actually expired.
   */
  user: Account | null;
  /**
   * Firebase has finished restoring (or failing to restore) a session. Until
   * then a guest and a returning user are indistinguishable, and showing
   * "Sign in" to somebody already signed in is a flicker that reads as a bug.
   */
  authReady: boolean;
  authOpen: boolean;

  queueOpen: boolean;
  libraryOpen: boolean;
  lyricsOpen: boolean;
  /** Open the lyrics panel straight into Select Lyrics (the card's SHARE). Session-only. */
  lyricsSelect: boolean;
  /** Epoch ms at which the sleep timer will pause playback, or null if off.
   *  Session-only (not persisted) — a timer shouldn't survive a reload. */
  sleepUntil: number | null;
  /** Arm/replace the sleep timer for [ms] from now, or null to cancel. */
  setSleepTimer: (ms: number | null) => void;
  /** Stop at the end of the current song — timed to the audio remaining. */
  sleepAtTrackEnd: () => void;
  /** Crossfade length in seconds between songs, 0 = off. On by default at 6s; the
   *  Crossfade controller only fades when > 0. */
  crossfadeSeconds: number;
  setCrossfadeSeconds: (s: number) => void;
  /** "Canvas" — a slow living-cover animation on the now-playing art. On by
   *  default; purely visual, never affects playback. */
  canvasEnabled: boolean;
  setCanvasEnabled: (on: boolean) => void;
  /** The library key of the playlist whose full detail screen is open, or null. */
  detailKey: string | null;
  /** A playlist shown in the detail screen that is NOT (yet) in the library —
   *  a Daily Mix someone opened to look at. Playing it is what saves it.
   *  Session-only, never persisted. */
  detailDraft: SavedList | null;
  /** The artist whose songs overlay is open, or null. Session-only (like
   *  detailKey) — never persisted. */
  artistView: string | null;
  /** The joined artist credit whose "open an artist" sheet is open, or null.
   *  Session-only (like artistView) — never persisted. */
  artistsOf: string | null;
  /** A YouTube channel URL to pre-fill and auto-run in the Library's Connectors
   *  panel — set when a channel link is pasted (it has no single playable item,
   *  so it opens the connector rather than playing). Session-only, consumed once. */
  connectorSeed: string | null;
  /** Which share card sheet is open, or null. */
  shareOpen: 'playlist' | 'song' | 'app' | 'jam' | 'playlists' | 'liked' | 'artist' | null;
  /** A specific song to share (song kind), when it isn't the playing one. */
  shareSong: OwnTrack | null;
  /** A specific list to share (playlist kind), when it isn't the playing one. */
  shareList: SavedList | null;
  /** The artist to share (artist kind): name, a cover, and a few songs. */
  shareArtist: { name: string; cover?: string; songs: { id?: string; title: string; artist?: string }[] } | null;
  /** The Insights panel (Mehfil Wrapped, any day) is open. */
  insightsOpen: boolean;
  /** The full-screen Recap story is open. */
  recapOpen: boolean;
  /** The guided tour is running. */
  tourOpen: boolean;

  /** An audio spot is playing between songs: the transport shows "Ad · 0:12",
   * seek and next are off, and Skip appears once [adSkippable]. Never
   * persisted — a reload is a new session. See lib/audioAd.ts. */
  adPlaying: boolean;
  adSecondsLeft: number;
  adSkippable: boolean;
  /** The spot's creative and length, so the player can show the ad the way it
   *  shows a song: its picture, its words, its own progress bar. */
  adItem: AdItem | null;
  adTotalSeconds: number;
  /** Artists the listener has opened (searched / tapped an avatar of), newest
   *  first — so a just-searched artist joins the "Artists for you" row. */
  recentArtists: { name: string; art?: string }[];
  /** Record an opened artist at the front of recentArtists (deduped by name). */
  recordArtistView: (name: string, art?: string) => void;
  /** Picked genres + artists from onboarding, or null if never set. Drives the
   *  "Made for you" home shelf. */
  taste: { genres: string[]; artists: string[] } | null;
  /** Whether the taste wizard has been shown (picked OR skipped) — shown once. */
  tasteSeen: boolean;
  /** The onboarding wizard overlay is open. */
  onboardingOpen: boolean;
  /**
   * Whether the first-run taste decision has been MADE this session — that the
   * wizard is either open, or was shown, or was ruled out.
   *
   * Session-only, deliberately not persisted: it exists so the tour can wait
   * its turn. The decision in PlayerHost is async (it may wait for auth and
   * read the account), so without this the tour's timer raced it and both
   * overlays opened on top of each other on a first visit. Left FALSE when the
   * decision is deferred — a signed-in visitor we cannot verify offline — which
   * correctly means no tour that session either.
   */
  tasteDecided: boolean;
  /** Whether the one-time first-run "sign in to sync" prompt has been shown. */
  loginPromptSeen: boolean;
};

type Actions = {
  set: (patch: Partial<State>) => void;

  toggle: () => void;
  next: () => void;
  prev: () => void;
  playAt: (index: number) => void;
  /**
   * Opens the most recent saved playlist that isn't the one already playing, so
   * a lone song (from search or a one-song link) that ends or is skipped past
   * flows into the library instead of stranding the listener. Returns true when
   * it started something. Injected by lib/actions (the store cannot open a saved
   * list itself — that lives there); defaults to a no-op until it is.
   */
  continueBeyondQueue: () => boolean;
  /** Reorders the queue. `from` and `to` are indices in `tracks`. */
  moveTrack: (from: number, to: number) => void;
  /** Appends songs to the queue. Returns how many were actually new. */
  /**
   * Add songs to the queue, right after the current one. `manual` is a song
   * the listener asked for by name from a menu — see the implementation.
   */
  appendTracks: (tracks: Track[], manual?: boolean) => number;
  /**
   * Re-insert the still-pending manual queue right after the current song —
   * called after a NEW context replaces the queue, so an "Add to queue" list
   * keeps following whatever plays. A no-op when nothing is pending.
   */
  injectManualQueue: () => void;
  /** Takes the queue off the embed's playlist so we own the order. */
  detachQueue: () => void;
  /** Virtual-queue only: resolve (if needed) and play the entry at `index`. */
  playVirtual: (index: number) => Promise<void>;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  toggleVideoMode: () => void;
  setRate: (rate: number) => void;
  setVideoSize: (size: VideoSize) => void;

  saveToLibrary: (entry: SavedList) => void;
  rememberList: (entry: SavedList) => void;
  /**
   * Adds playlists in bulk without pretending they were played. Returns how
   * many were new.
   */
  importLists: (entries: SavedList[]) => number;
  renameList: (list: string, name: string) => void;

  /**
   * Playlists the listener builds themselves. These live in the same library as
   * every other kind — see lib/ownLists for why — so renaming, pinning and
   * removing them already work through the actions above.
   */
  createOwnList: (name: string) => string;
  /** Add a song, refusing one that is already there. Says which happened. */
  addToOwnList: (list: string, track: OwnTrack) => 'added' | 'duplicate' | 'full';
  removeFromOwnList: (list: string, track: OwnTrack) => void;
  /** Adds a single song to the auto-collected "Mixes" playlist (see MIXES_ID). */
  addToMixes: (track: OwnTrack) => void;
  /** Pin a playlist to the top of the library, or unpin it. */
  togglePin: (list: string) => void;
  removeFromLibrary: (list: string) => void;
  clearDeletedLists: (ids: string[]) => void;

  /** Record a play (de-duped by song, bumps its date) — feeds history. */
  recordPlay: (track: Track) => void;
  /** Drop a song from history (keeps its like, if any). Local to this browser. */
  removeFromHistory: (id: string) => void;
  /** Like an unliked song / unlike a liked one. Returns the new liked state. */
  toggleLikeSong: (track: Track) => boolean;
  blockSong: (track: Track) => void;
  unblockSong: (id: string) => void;
  /** Lift whatever is keeping this track out — the song, its artists, or both. */
  allowAgain: (track: { id?: string; artist?: string }) => { song: boolean; artists: string[] };
  blockArtist: (name: string) => void;
  unblockArtist: (name: string) => void;
  clearBlocked: () => void;
  /** Fold the account's blocklist in; true when anything moved. */
  mergeBlocked: (remote: unknown) => boolean;
  /** Fold another device's songs in (newest play wins, a like on either sticks). */
  mergeSongs: (remote: SongEntry[]) => void;
};

/**
 * A link-formed list's songs, for when it is about to be edited. Its tracks are
 * not stored inline (they are re-fetched from the link on open), so they are
 * recovered from the song index, which holds every song of a list once it has
 * been opened. Empty when the list has never been opened.
 */
function recoverTracks(entry: SavedList): OwnTrack[] {
  if (entry.tracks?.length) return entry.tracks;
  const seen = new Set<string>();
  const out: OwnTrack[] = [];
  for (const s of readSongs()) {
    if (s.list !== entry.list) continue;
    const key = s.id || s.title;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: s.id || undefined, title: s.title, artist: s.artist || undefined });
  }
  return out;
}

/**
 * The list to store an edit onto: an own list unchanged, or a link-formed list
 * promoted to your own copy (source 'own', its songs recovered inline) so the
 * edit sticks and syncs instead of being re-imported over.
 */
function asEditable(entry: SavedList): SavedList {
  if (entry.source === 'own') return entry;
  const tracks = recoverTracks(entry);
  return { ...entry, source: 'own', tracks, count: tracks.length || entry.count };
}

/** The live queue as own-list songs, for writing an edit back to the library. */
function ownTracksFromQueue(tracks: Track[]): OwnTrack[] {
  return tracks.slice(0, OWN_TRACK_MAX).map((t) => ({
    ...(t.id ? { id: t.id } : {}),
    // An entry with no title yet is one an import has not named; its query is
    // the best name there is.
    title: t.title ?? t.query ?? 'Untitled',
    ...(t.artist ? { artist: t.artist } : {}),
    ...(t.art ? { art: t.art } : {}),
    ...(t.seconds ? { seconds: t.seconds } : {}),
  }));
}

/**
 * Write the current queue back to the saved list it came from, so an edit —
 * a merge, a reorder — sticks across a refresh and a sync instead of being
 * re-imported over.
 *
 * A LINK-FORMED list (YouTube / import / mix) is promoted to your own copy
 * first (source 'own', songs inline): those kinds are references that reload
 * from their source, so without this the edit is thrown away on the next load.
 * That is exactly the "I reordered a merged song, synced, refreshed, and it
 * vanished" bug. No saved list for what's playing → nothing to persist.
 */
function persistQueueEdit(
  get: () => State & Actions,
  set: (partial: Partial<State & Actions>) => void,
): void {
  const s = get();
  const key = s.sourceUrl ?? s.listId;
  if (!key) return;
  const saved = s.library.find((l) => l.list === key);
  if (!saved) return;
  const editable = asEditable(saved);
  const tracks = ownTracksFromQueue(s.tracks);
  set({
    library: s.library.map((l) =>
      l.list === saved.list ? { ...editable, tracks, count: tracks.length } : l,
    ),
  });
}

/** The shuffle-bag signature (length + first track), reset when the queue changes. */
export function shuffleSignature(tracks: Track[]): string {
  return `${tracks.length}:${tracks[0]?.id ?? tracks[0]?.title ?? ''}`;
}

/** The next index for a no-repeat shuffle over the live queue. */
function shufflePick(tracks: Track[], current: number): number {
  return shuffleNext(tracks.length, current, (i) => !!tracks[i]?.missing, shuffleSignature(tracks));
}

/**
 * A STORE WRITE BEFORE REHYDRATION USED TO DESTROY THE SAVED STATE.
 *
 * `skipHydration` means the store starts on its defaults and <PlayerHost/>
 * rehydrates by hand, deliberately, so the SSR markup and the first client
 * render match. But persist writes on EVERY `set`, and something always sets
 * before that promise resolves — `app/page.tsx` closes home on mount, for one.
 * That write saved the DEFAULTS over the real blob, and the rehydrate that
 * followed then read back what it had just overwritten.
 *
 * Measured, not theorised: taste saved as `true` on one visit read `false` from
 * the first millisecond of the next, so the genre wizard asked again every
 * single visit, and the tour piled on top of it.
 *
 * So writes are held until a rehydrate has run. Reads are never held — the
 * point is only to stop the defaults escaping to disk before the real values
 * are in memory. Nothing persists on a page that never rehydrates (the static
 * content pages), which is correct: they have no player state to save.
 */
let hydrated = false;

const holdWritesUntilHydrated = createJSONStorage(() => ({
  getItem: (name: string) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null; // private mode, or storage disabled
    }
  },
  setItem: (name: string, value: string) => {
    if (!hydrated) return;
    try {
      localStorage.setItem(name, value);
    } catch {
      /* full or blocked — losing a write is survivable, throwing is not */
    }
  },
  removeItem: (name: string) => {
    try {
      localStorage.removeItem(name);
    } catch {
      /* nothing to do */
    }
  },
}));

// The sleep-timer handle — module scope, not state (a raw timeout id).
let sleepHandle: ReturnType<typeof setTimeout> | null = null;

/**
 * THE ONE WAY THE BLOCKLIST CHANGES.
 *
 * Every block, unblock and merge goes through here, for two reasons:
 *  * the LEDGER is the truth and the two lists are derived from it, so they
 *    cannot drift apart — a block that is in one and not the other is a song
 *    that shows as blocked and plays anyway;
 *  * a browser that blocked things BEFORE blocks had timestamps has two
 *    arrays and no ledger. [ensureLog] builds one from them the first time
 *    anything touches the blocklist, so an upgrade keeps what was blocked
 *    instead of silently emptying it on the first unrelated change.
 */
function bumpBlocked(
  get: () => State & Actions,
  change: (log: BlockedLog, now: number) => Partial<BlockedLog>,
): Pick<State, 'blockedLog' | 'blockedSongs' | 'blockedArtists'> {
  const base = ensureLog(get());
  const patch = change(base, Date.now());
  const log: BlockedLog = {
    songs: patch.songs ?? base.songs,
    artists: patch.artists ?? base.artists,
  };
  return {
    blockedLog: log,
    blockedSongs: activeSongs(log),
    blockedArtists: activeArtists(log),
  };
}

/** The ledger, built from the old timestamp-less arrays if there isn't one. */
function ensureLog(s: State): BlockedLog {
  const log = s.blockedLog;
  if (log && (log.songs.length || log.artists.length)) return log;
  if (s.blockedSongs.length || s.blockedArtists.length) {
    return logFromLegacy(s.blockedSongs, s.blockedArtists);
  }
  return log ?? emptyBlockedLog();
}

/**
 * A BLOCK TAKES EFFECT AT ONCE, WHEREVER IT WAS MADE.
 *
 * Blocking the artist of the song playing — from a row in search, from the
 * player's menu, from anywhere that ever gains a block button — has to move
 * off it, not wait for the song to end. One call from the two block actions
 * covers every surface; a hand-written "and skip" at each button covers only
 * the ones that remembered, which is how a blocked song kept playing.
 *
 * Paused is left alone on purpose: nothing is being heard, and `toggle` refuses
 * to resume a blocked song — so blocking never starts audio nobody asked for.
 */
function leaveIfBlocked(get: () => State & Actions): void {
  const { tracks, index, blockedSongs, blockedArtists, playing, intent, mode } = get();
  const cur = tracks[index];
  if (!cur || !isBlockedTrack(cur, blockedSongs, blockedArtists)) return;
  if (!playing && intent !== 'play') return;
  // In `yt` mode the embed owns what comes next and would simply play its own
  // next video. Take the order back first, then move off this song.
  if (mode === 'yt') get().detachQueue();
  get().playAt(index);
}

export const usePlayer = create<State & Actions>()(
  persist(
    (set, get) => ({
      player: null,
      playerReady: false,
      engine: 'yt',
      unlocked: false,
      everPlayed: false,

      status: 'idle',
      error: null,

      homeOpen: false,
      addingSong: null,
      listId: null,
      listTitle: '',
      listArt: null,
      tracks: [],
      index: 0,
      truncated: false,
      manualQueue: [],
      mode: 'yt',
      sourceUrl: null,

      playing: false,
      buffering: false,
      stalled: false,
      intent: 'pause',
      position: 0,
      duration: 0,

      volume: 80,
      muted: false,
      shuffle: false,
      repeat: 'all',
      videoMode: false,
      backgroundUnavailable: false,

      rate: 1,
      jam: null,
      jamHost: false,
      jamOpen: false,
      jamInvite: null,
      jamMembers: [],
      jamApproved: false,
      jamPendingJoin: null,
      rates: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
      rateChangedAt: 0,
      videoSize: 'large',
      textScale: 1,

      library: [],
      deletedLists: [],
      songs: {},
      blockedSongs: [],
      blockedArtists: [],
      blockedLog: emptyBlockedLog(),
      recEvents: [],
      stations: [],

      user: null,
      authReady: false,
      authOpen: false,

      queueOpen: false,
      libraryOpen: false,
      lyricsOpen: false,
      lyricsSelect: false,
      sleepUntil: null,
      crossfadeSeconds: 6,
      canvasEnabled: true,
      detailKey: null,
      detailDraft: null,
      artistView: null,
      artistsOf: null,
      connectorSeed: null,
      recentArtists: [],
      shareOpen: null,
      shareSong: null,
      shareList: null,
      shareArtist: null,
      insightsOpen: false,
      recapOpen: false,
      tourOpen: false,
      adPlaying: false,
      adSecondsLeft: 0,
      adSkippable: false,
      adItem: null,
      adTotalSeconds: 0,
      taste: null,
      tasteSeen: false,
      onboardingOpen: false,
      tasteDecided: false,
      loginPromptSeen: false,

      set: (patch) => set(patch),

      // Overridden by lib/actions once it loads (it owns opening saved lists).
      continueBeyondQueue: () => false,

      toggle: () => {
        const { player, playing, position, tracks, index, blockedSongs, blockedArtists } = get();
        /**
         * A SONG BLOCKED WHILE IT SAT PAUSED MUST NOT COME BACK on the play
         * button — here, on a media key, or from the OS media controls, none of
         * which go near a list anyone can see. `playAt` refuses it and moves to
         * something that can play, or stops and says why.
         */
        if (!playing && tracks[index] && isBlockedTrack(tracks[index], blockedSongs, blockedArtists)) {
          return void get().playAt(index);
        }
        /**
         * No embed. Record the intent rather than swallowing the press: the
         * reconcile loop rebuilds a player that never arrived, and plays as soon
         * as it has one. A button that does nothing at all, silently, is how
         * "the play button is broken" happens.
         */
        if (!player) {
          // A song once marked missing is never retried by the reconcile loop,
          // so a press of play on it did nothing, forever (reported 26 Nov: five
          // presses, queue of 11, no sound). The mark can be stale — a search
          // that failed on a bad connection — and a deliberate press is reason
          // enough to look again. If it is still not found the song is marked
          // again and the queue moves on to one that can play.
          const cur = tracks[index];
          if (get().mode === 'virtual' && cur?.missing) {
            set({ tracks: tracks.map((t, i) => (i === index ? { ...t, missing: false } : t)) });
          }
          set({ intent: 'play', unlocked: true, playing: false });
          recordOurs('play:user-no-player', { at: Math.round(position) });
          return;
        }

        if (playing) {
          try {
            player.pauseVideo();
          } catch {
            // Object without an iframe. Treat it as stopped; the loop rebuilds.
          }
          set({ playing: false, intent: 'pause' });
          // Attributed, so the report can tell a pause the listener asked for
          // from one that simply happened — the whole question being chased.
          recordOurs('pause:user', { at: Math.round(position) });
        } else {
          // A stalled stream can come back rewound to 0. Resuming must not
          // throw away where the listener actually was.
          let at = position;
          try {
            at = player.getCurrentTime?.() ?? 0;
            if (position > 3 && at < 1) player.seekTo(position, true);
            player.playVideo();
          } catch {
            // Same again: recorded as wanted, rebuilt by the reconcile loop.
          }
          // Optimistic: the state-change event confirms it a beat later.
          set({ playing: true, intent: 'play', unlocked: true });
          recordOurs('play:user', { at: Math.round(at) });
        }
        track(playing ? 'pause' : 'play', { index: get().index });
      },

      next: () => {
        const { mode, index, tracks, shuffle, playVirtual, player, continueBeyondQueue } = get();
        set({ unlocked: true, intent: 'play', position: 0, duration: 0, stalled: false });
        track('skip_next');

        // A lone song (opened from search or a one-song link) has nothing to
        // advance to — replaying it on Next is the "stuck on one song" report.
        // Flow into the most recent saved playlist instead. Only for a single
        // song: a real queue's Next still moves within it / wraps, as before.
        if (tracks.length <= 1 && continueBeyondQueue()) return;

        /**
         * The queue is a loop in both directions: Next on the last song goes to
         * the first, Previous on the first goes to the last. That is what every
         * player does, and it is what the buttons look like they promise —
         * previously Next simply stopped dead at the end unless Repeat was on.
         */
        if (mode === 'yt') {
          // nextVideo() does not wrap, so the last track is handled by us.
          if (index + 1 < tracks.length) player?.nextVideo();
          else get().playAt(0);
          return;
        }
        // A virtual queue has no player-side playlist to advance, so we do it.
        if (shuffle && tracks.length > 1) {
          return void playVirtual(shufflePick(tracks, index));
        }
        const at = index + 1;
        if (at < tracks.length) return void playVirtual(at);
        // Wrap regardless of Repeat: Repeat governs what happens when a song
        // ENDS on its own, not what a deliberate press of Next should do.
        if (tracks.length) return void playVirtual(0);
        set({ playing: false, intent: 'pause' }); // nothing queued at all
      },

      prev: () => {
        const { mode, player, position, index, playVirtual, continueBeyondQueue } = get();
        set({ unlocked: true, intent: 'play', position: 0, duration: 0, stalled: false });
        track('skip_prev');

        // Restart the track first, like every real player does.
        if (position > 4) {
          player?.seekTo(0, true);
          return;
        }
        const { tracks } = get();

        // Same as Next: a lone song has nothing before it, so Previous flows into
        // the saved library rather than replaying the one song forever.
        if (tracks.length <= 1 && continueBeyondQueue()) return;
        if (mode === 'yt') {
          // previousVideo() does not wrap either.
          if (index > 0) player?.previousVideo();
          else if (tracks.length) get().playAt(tracks.length - 1);
          return;
        }
        if (index > 0) return void playVirtual(index - 1);
        if (tracks.length) return void playVirtual(tracks.length - 1);
      },

      /**
       * TAKES THE QUEUE OFF THE EMBED'S PLAYLIST.
       *
       * In 'yt' mode the embed owns the running order: it decides what plays
       * next, from ITS copy of the playlist, which cannot be reordered or added
       * to. The moment the listener changes that order — by dragging a row, by
       * adding songs, by asking to repeat one — the two disagree, and the list
       * on screen is not the list that plays.
       *
       * Reloading the current video on its own detaches it: nothing advances
       * unless we advance it. It resumes at the same second, so what you hear is
       * a moment of buffering rather than a restart.
       */
      detachQueue: () => {
        const { mode, player, tracks, index, position } = get();
        if (mode === 'virtual') return;
        set({ mode: 'virtual' });

        const id = tracks[index]?.id;
        if (!player || !id) return;
        try {
          player.loadVideoById({ videoId: id, startSeconds: Math.max(0, position - 0.4) });
        } catch {
          // Still virtual: the reconcile loop will get playback going again.
        }
      },

      appendTracks: (incoming, manual = false) => {
        if (!incoming.length) return 0;
        const { tracks, detachQueue } = get();

        /**
         * A song already in the queue is not added twice — merging two
         * playlists that overlap should not produce a queue full of pairs.
         *
         * EXCEPT for a `manual` add: one song, chosen by name from a menu.
         * "Add to queue" on a song further down the playlist you are playing
         * means play it NEXT, and this filter used to drop it silently while
         * the menu still closed as though it had worked — the "add to queue
         * does nothing for some songs" report. A pasted link is not manual: it
         * can carry a whole playlist, and it reports its count, so the
         * listener is told when everything in it was already here.
         *
         * `sameSong` rather than a key, and the difference is the whole reason
         * anyone merges. A song met in a YouTube list knows its video id; the
         * same song arriving from a Spotify import knows only a title and an
         * artist until the queue reaches it. Keyed on `id ?? query ?? title`
         * those are two different strings, so every overlapping song came
         * through twice — which is exactly the case a merge is for.
         *
         * The rule is the one own playlists use: the id where both know it,
         * and otherwise title AND artist with punctuation stripped. Never the
         * title alone, because a cover shares it, and swallowing a cover as a
         * duplicate of the song it covers is its own bug.
         */
        const kept = manual ? [] : tracks.slice();
        const fresh = incoming.filter((t) => {
          if (kept.some((have) => sameSong(have, t))) return false;
          kept.push(t);
          return true;
        });
        if (!fresh.length) return 0;

        // The order is ours from here, or the embed would keep playing its own.
        detachQueue();
        // Insert right AFTER the current song (Spotify's "play next" / manual
        // queue) rather than at the very end, so an "Add to queue" plays next in
        // the queue you're building. The current index is unchanged (we insert
        // after it), so "now playing" still points at the same song.
        const cur = get().index;
        const q = get().tracks.slice();
        q.splice(cur + 1, 0, ...fresh);
        // Remember them as the manual queue, so they survive a later new context
        // (a search / another playlist) — see injectManualQueue.
        const manualQueue = [...get().manualQueue, ...fresh];
        set({ tracks: q, truncated: false, manualQueue });

        /**
         * MERGING INTO A SAVED PLAYLIST CHANGES THE PLAYLIST.
         *
         * A queue built from a list you saved is a thing you expect to still
         * hold what you put in it — here and on your other devices. Writing the
         * merge back (promoting a link-formed list to your own copy) is what
         * makes the merged song survive a sync and a refresh instead of being
         * re-imported over and vanishing.
         */
        const saved = Boolean(get().library.find((l) => l.list === (get().sourceUrl ?? get().listId)));
        persistQueueEdit(get, set);

        track('append_tracks', { count: fresh.length, own: saved });
        return fresh.length;
      },

      injectManualQueue: () => {
        const { manualQueue, tracks, index } = get();
        if (!manualQueue.length) return;
        // Only the ones not already in the new queue (dedup by sameSong), so a
        // context that already contains a manual song doesn't double it.
        const pending = manualQueue.filter((m) => !tracks.some((t) => sameSong(t, m)));
        if (!pending.length) return;
        // The order is ours now; splice right after the current song.
        get().detachQueue();
        const q = get().tracks.slice();
        q.splice(index + 1, 0, ...pending);
        set({ tracks: q, truncated: false });
      },

      recordArtistView: (name, art) => {
        const n = name.trim();
        if (!n) return;
        const prev = get().recentArtists;
        const carried = art ?? prev.find((r) => r.name.toLowerCase() === n.toLowerCase())?.art;
        const next = [
          carried ? { name: n, art: carried } : { name: n },
          ...prev.filter((r) => r.name.toLowerCase() !== n.toLowerCase()),
        ].slice(0, 12);
        set({ recentArtists: next });
      },

      moveTrack: (from, to) => {
        const { tracks, index, mode } = get();
        if (from === to) return;
        if (from < 0 || from >= tracks.length || to < 0 || to >= tracks.length) return;

        const next = tracks.slice();
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);

        /**
         * Keep pointing at the SONG that is playing, not at the slot it used to
         * occupy — otherwise dragging something above the current track silently
         * changes what "now playing" means.
         */
        let nextIndex = index;
        if (index === from) nextIndex = to;
        else if (from < index && to >= index) nextIndex = index - 1;
        else if (from > index && to <= index) nextIndex = index + 1;

        // See detachQueue: a reordered list has to stop being the embed's.
        set({ tracks: next, index: nextIndex });
        if (mode === 'yt') get().detachQueue();
        // Persist the new order to the saved list (promoting a link-formed one
        // to your own copy), so a reorder survives a sync and a refresh.
        persistQueueEdit(get, set);
        track('reorder_queue', { from, to });
      },

      playAt: (index) => {
        const { mode, player, tracks, playVirtual, blockedSongs, blockedArtists } = get();
        if (index < 0 || index >= tracks.length) return;
        track('select_track', { index });

        /**
         * NEVER PLAY SOMETHING BLOCKED, in either mode. `playVirtual` carries
         * the rule for a virtual queue, but a YouTube-playlist queue goes
         * straight to `playVideoAt` below and used to skip the check entirely
         * — measured on the live site: blocking a song and then clicking its
         * own row played it, with the Blocked panel open beside it saying
         * "these never play".
         */
        if (isBlockedTrack(tracks[index], blockedSongs, blockedArtists)) {
          const allowed = nextAllowedIndex(tracks, index, blockedSongs, blockedArtists);
          if (allowed === null) {
            set({
              playing: false,
              intent: 'pause',
              error: 'Everything here is blocked. Unblock something in Settings to play it.',
            });
            return;
          }
          if (allowed !== index) return void get().playAt(allowed);
        }

        if (mode === 'virtual') return void playVirtual(index);
        if (!player) return;
        try {
          player.playVideoAt(index);
        } catch {
          // A stale player (object outlived its iframe — see the generation notes
          // in actions.ts) throws "reading 'src' of null" from the YT widget and,
          // uncaught, white-screens the whole app. Drop it so the reconcile loop
          // rebuilds and plays this track.
          set({ player: null, playerReady: false, index });
          return;
        }
        set({ index, position: 0, duration: 0, unlocked: true, playing: true, intent: 'play', stalled: false });
      },

      /**
       * Plays one entry of a virtual queue, matching it to a YouTube video first
       * if that has not happened yet. Unmatched tracks are marked and skipped
       * rather than stalling the queue.
       */
      playVirtual: async (index) => {
        const { tracks, player, blockedSongs, blockedArtists } = get();
        const entry = tracks[index];
        if (!entry || !player) return;

        /**
         * NEVER PLAY SOMETHING BLOCKED. Every virtual queue reaches a song
         * through here — next, previous, a tap on a row, the end of a track —
         * so this is the one place the rule has to hold.
         *
         * A queue is normally filtered when it is BUILT, so this is the second
         * line: the song blocked while it sat in a live queue, and the import
         * whose artist was only known once it resolved.
         *
         * `nextAllowedIndex` wraps once and stops, so the recursion below is
         * one deep — the index it returns is not blocked. Everything blocked
         * is a real state (block an artist, then open their page) and it says
         * so rather than spinning.
         */
        if (isBlockedTrack(entry, blockedSongs, blockedArtists)) {
          const allowed = nextAllowedIndex(tracks, index, blockedSongs, blockedArtists);
          if (allowed === null) {
            set({
              playing: false,
              intent: 'pause',
              buffering: false,
              error: 'Everything here is blocked. Unblock something in Settings to play it.',
            });
            return;
          }
          return void get().playVirtual(allowed);
        }

        set({
          index,
          position: 0,
          duration: 0,
          unlocked: true,
          intent: 'play',
          buffering: true,
          stalled: false,
        });

        let id = entry.id ?? null;
        if (!id) {
          const query = entry.query ?? trackQuery(entry.title ?? '', entry.artist);
          id = await resolveQuery(query);

          // The listener may have moved on while we were searching.
          if (get().index !== index) return;

          if (!id) {
            set({
              tracks: get().tracks.map((t, i) => (i === index ? { ...t, missing: true } : t)),
              buffering: false,
              // Drop it from the manual queue too — otherwise recordPlay (which
              // only runs on a PLAYING event) never removes an unresolvable song,
              // and injectManualQueue re-inserts a phantom "Could not find" row
              // after the current song on every later search / playlist open.
              manualQueue: get().manualQueue.filter((m) => !sameSong(m, entry)),
            });
            const remaining = get().tracks.filter((t) => !t.missing).length;
            if (remaining > 0) get().next();
            else set({ playing: false, intent: 'pause', error: 'None of these songs could be found to play.' });
            return;
          }
          set({ tracks: get().tracks.map((t, i) => (i === index ? { ...t, id: id! } : t)) });
        }

        // The synchronous set() above and the resolve await can each fire the
        // host subscription and trigger an engine swap (this track needs the
        // other engine) that destroys the captured player and rebuilds a fresh
        // one ALREADY loading this track. So load only if the live player is
        // still the one we captured — calling into the destroyed one would throw,
        // and the catch would then null out the new player the swap just built.
        if (get().player === player) {
          try {
            player.loadVideoById(id);
          } catch {
            // Same stale-player guard as playAt: never let a dead embed's throw
            // white-screen the app. Drop it and the reconcile loop rebuilds around
            // this track, which is already the current index.
            set({ player: null, playerReady: false, buffering: false });
            return;
          }
        }
        set({ playing: true });

        // Warm the next couple so the transition is instant.
        const upcoming = get()
          .tracks.slice(index + 1, index + 3)
          .filter((t) => !t.id && !t.missing)
          .map((t) => t.query ?? trackQuery(t.title ?? '', t.artist));
        if (upcoming.length) prefetchQueries(upcoming);
      },

      seek: (seconds) => {
        const { player, duration } = get();

        /**
         * Clamped, and never past the end. A lyric line's timestamp comes from
         * LRCLIB, which is matched by title and can be a slightly different
         * recording — so it can legitimately point beyond this video's length.
         * Writing that straight into `position` used to leave the transport
         * showing a time past the end of the track.
         */
        const target = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
        const safe = duration > 0 ? Math.min(target, duration) : target;

        player?.seekTo(safe, true);
        set({ position: safe });
      },

      setVolume: (volume) => {
        const clamped = Math.max(0, Math.min(100, Math.round(volume)));
        const { player } = get();
        player?.setVolume(clamped);
        if (clamped > 0 && get().muted) player?.unMute();
        set({ volume: clamped, muted: clamped === 0 ? get().muted : false });
      },

      toggleMute: () => {
        const { player, muted } = get();
        if (muted) player?.unMute();
        else player?.mute();
        set({ muted: !muted });
      },

      toggleShuffle: () => {
        const next = !get().shuffle;
        get().player?.setShuffle(next);
        set({ shuffle: next });
        track('toggle_shuffle', { on: next });
      },

      toggleRepeat: () => {
        const order: Repeat[] = ['off', 'all', 'one'];
        const next = order[(order.indexOf(get().repeat) + 1) % order.length];
        const { player, mode, tracks, index } = get();
        // The embed's own loop only ever means "loop the playlist".
        player?.setLoop(next === 'all');
        set({ repeat: next });

        /**
         * REPEAT-ONE HAS TO LEAVE THE EMBED'S PLAYLIST.
         *
         * Inside one, the embed decides when to move on — and mid-playlist it
         * often never reports ENDED at all, so there is no reliable moment for us
         * to say "play it again": measured, the next song simply started. Timing
         * the end ourselves means either cutting the last second off every loop
         * or losing the race.
         *
         * So the current video is reloaded on its own, detached from the
         * playlist, and the queue becomes ours to drive — exactly what happens
         * when someone reorders it. Nothing advances unless we advance it, and
         * ENDED then means what it says. It resumes at the same second, so the
         * listener hears a buffer, not a restart.
         */
        if (next === 'one') get().detachQueue();

        track('toggle_repeat', { mode: next });
      },

      toggleVideoMode: () => {
        const next = !get().videoMode;
        // Only the wrapper's CSS changes — the iframe is never re-parented, so
        // playback continues straight through the switch.
        //
        // Entering video ALSO leaves Home: page.tsx gates the whole home/player
        // area behind `!videoMode`, so video-on while home-open is a state the
        // "Watch video" button never produces (you're on Now Playing when you
        // press it) — reached only by the `v`/`f` keys from Home. Clearing it
        // keeps video mode to the one, tested combination.
        set({ videoMode: next, queueOpen: false, libraryOpen: false, ...(next ? { homeOpen: false } : {}) });
        track('toggle_video_mode', { on: next });
      },

      /**
       * Applies a playback rate, snapped to something the player will honour.
       *
       * The IFrame API ignores any rate outside `getAvailablePlaybackRates()`,
       * so an un-snapped value would look like it worked and change nothing.
       * Input is sanitised first: finite, positive, two decimals, clamped to the
       * supported range.
       */
      setRate: (input) => {
        const { player, rates } = get();
        if (!Number.isFinite(input) || input <= 0) return;

        const rounded = Math.round(input * 100) / 100;
        const min = Math.min(...rates);
        const max = Math.max(...rates);
        const clamped = Math.min(max, Math.max(min, rounded));
        // Nearest supported rate, so the UI never shows a lie.
        const rate = rates.reduce((best, r) =>
          Math.abs(r - clamped) < Math.abs(best - clamped) ? r : best,
        );

        /**
         * The choice is recorded whether or not the player accepts it now.
         *
         * This was one call away from the store and unguarded — the only such
         * call in the app. A player mid-rebuild has no `setPlaybackRate` yet,
         * and the throw took `set({ rate })` with it: the speed the listener
         * picked was silently dropped and the buttons snapped back. `applyRate`
         * puts it on the player at the next PLAYING regardless, so the store
         * leading is not just safe, it is what makes the setting stick across a
         * track change.
         */
        try {
          player?.setPlaybackRate(rate);
        } catch {
          /* not ready — applyRate re-asserts it when the track starts */
        }
        set({ rate, rateChangedAt: Date.now() });
        track('set_rate', { rate });
      },

      // ── sleep timer ─────────────────────────────────────────────────────────
      // Pause after a set time (or at the end of the song). A plain setTimeout
      // that calls pause() — no engine change. The handle lives in module scope
      // (sleepHandle) since it isn't state; sleepUntil drives the countdown UI.
      setSleepTimer: (ms) => {
        if (sleepHandle) { clearTimeout(sleepHandle); sleepHandle = null; }
        if (ms == null || ms <= 0) {
          set({ sleepUntil: null });
          return;
        }
        sleepHandle = setTimeout(() => {
          sleepHandle = null;
          set({ sleepUntil: null });
          const s = get();
          // Pause via intent so the reconcile loop keeps it paused.
          if (s.playing || s.intent === 'play') s.toggle();
        }, ms);
        set({ sleepUntil: Date.now() + ms });
        track('sleep_timer', { minutes: Math.round(ms / 60000) });
      },

      sleepAtTrackEnd: () => {
        const { duration, position } = get();
        const left = (duration - position) * 1000;
        get().setSleepTimer(left > 0 ? left : 1000);
      },

      setCrossfadeSeconds: (s) => {
        const v = Math.max(0, Math.min(12, Math.round(s)));
        set({ crossfadeSeconds: v });
        // Turning it off mid-fade: restore the listener's real level at once.
        if (v === 0) {
          const { player, volume, muted } = get();
          try { player?.setVolume(muted ? 0 : volume); } catch { /* not ready */ }
        }
        track('crossfade', { seconds: v });
      },

      setCanvasEnabled: (on) => {
        set({ canvasEnabled: on });
        track('canvas', { on });
      },

      setVideoSize: (videoSize) => {
        set({ videoSize });
        track('set_video_size', { size: videoSize });
      },

      saveToLibrary: (entry) => get().rememberList({ ...entry, pinned: true }),

      /**
       * Every playlist you open is kept, so nobody has to hunt down the same
       * link twice. Reopening one MERGES rather than replaces: a name the
       * listener typed, and the fact they pinned it, must survive the source
       * handing back a different title or count later.
       */
      rememberList: (entry) => {
        const existing = get().library.find((l) => l.list === entry.list);
        const merged: SavedList = {
          ...existing,
          ...entry,
          name: entry.name ?? existing?.name,
          pinned: entry.pinned ?? existing?.pinned,
          savedAt: existing?.savedAt ?? entry.savedAt,
          playedAt: Date.now(),
          plays: (existing?.plays ?? 0) + 1,
        };
        set({
          library: [merged, ...get().library.filter((l) => l.list !== entry.list)].slice(0, LIBRARY_MAX),
          // Re-adding a list cancels any pending delete for it.
          deletedLists: get().deletedLists.filter((k) => k !== entry.list),
        });
      },

      createOwnList: (name) => {
        const entry = newOwnList(name);
        set({ library: [entry, ...get().library].slice(0, LIBRARY_MAX) });
        return entry.list;
      },

      addToOwnList: (list, track) => {
        const entry = get().library.find((l) => l.list === list);
        if (!entry) return 'full';
        // Editing a LINK-formed list turns it into your own copy — stored and
        // synced, never re-imported over your edits. Recover its songs first so
        // none are lost in the conversion.
        const base = asEditable(entry);
        const { list: next, outcome } = addToOwn(base, track);
        if (outcome !== 'added') return outcome;
        set({ library: get().library.map((l) => (l.list === list ? next : l)) });
        return outcome;
      },

      removeFromOwnList: (list, track) =>
        set({
          library: get().library.map((l) =>
            l.list === list ? removeFromOwn(asEditable(l), track) : l,
          ),
        }),

      addToMixes: (track) => {
        if (!track.title && !track.id) return;
        const lib = get().library;
        const cur = lib.find((l) => l.list === MIXES_ID);
        if (cur) {
          const { list: next, outcome } = addToOwn(cur, track);
          if (outcome !== 'added') return; // already there, or full
          set({ library: lib.map((l) => (l.list === MIXES_ID ? next : l)) });
        } else {
          const fresh = addToOwn(
            { list: MIXES_ID, title: 'Mixes', count: 0, savedAt: Date.now(), source: 'own', tracks: [] },
            track,
          ).list;
          set({ library: [fresh, ...lib].slice(0, LIBRARY_MAX) });
        }
      },

      renameList: (list, name) =>
        set({
          library: get().library.map((l) =>
            // An empty name is a request to go back to the source's own title,
            // not a request to be called "".
            l.list === list ? { ...l, name: name.trim() || undefined } : l,
          ),
        }),

      togglePin: (list) =>
        set({
          library: get().library.map((l) =>
            l.list === list ? { ...l, pinned: !l.pinned } : l,
          ),
        }),

      recordPlay: (track) => {
        // A song started. The ads layer counts these — and only these — to
        // decide when an audio spot is due; a spot is never recorded, so it is
        // invisible to history, stats and the counters alike.
        noteSongStarted();
        const cur = get().songs;
        // By video id where the track has one, by NAME where it doesn't: a
        // catalogue song used to stop here and never reach history at all.
        const id = songEntryKey(cur, track);
        if (!id) return;
        const existing = cur[id];
        const entry: SongEntry = {
          v: id,
          t: track.title || existing?.t || 'Unknown',
          a: track.artist ?? existing?.a,
          u: track.art ?? existing?.u,
          p: Date.now(),
          l: existing?.l,
          // Carry the history-removal tombstone; a fresh play (p = now > r) will
          // correctly out-vote it and restore the song to history.
          ...(existing?.r ? { r: existing.r } : {}),
        };
        // A manually-queued song that's now playing has been consumed — drop it
        // so it isn't re-inserted after the next context change.
        const manualQueue = get().manualQueue.filter((m) => !sameSong(m, track));
        set({ songs: trimSongs({ ...cur, [id]: entry }), manualQueue });

        // Any song played OUTSIDE a real saved collection is collected into
        // "Mixes": `listId` is null for a search/link/song tap, and the shared
        // discovery id ('mehfil:for-you') for a shelf / artist / Popular / radio
        // play. A saved playlist, Liked Songs, On Repeat or Mixes itself names
        // its own list id, so a song played from one never spawns a Mixes copy.
        const lid = get().listId;
        if (lid === null || lid === 'mehfil:for-you') {
          get().addToMixes({
            id,
            title: entry.t,
            ...(entry.a ? { artist: entry.a } : {}),
            ...(entry.u ? { art: entry.u } : {}),
          });
        }
      },

      /**
       * A song with no id yet is not a song anything can match on — an
       * unresolved import entry — so blocking it would store an empty key that
       * matched every other track without one.
       */
      blockSong: (track) => {
        const id = track.id;
        if (!id) return;
        if (get().blockedSongs.some((b) => b.id === id)) return;
        set(bumpBlocked(get, (log, now) => ({
          songs: blockRow(
            log.songs,
            { k: id, t: track.title ?? '', ...(track.artist ? { a: track.artist } : {}) },
            now,
          ),
        })));
        leaveIfBlocked(get);
      },
      unblockSong: (id) =>
        set(bumpBlocked(get, (log, now) => ({ songs: liftRows(log.songs, [id], now) }))),
      /**
       * One confirmation has to be enough. Unblocking only the SONG leaves a
       * song by a blocked artist exactly as unplayable as before, which reads
       * as a button that did nothing — so this lifts everything holding the
       * track back and reports what it lifted, for the undo.
       */
      allowAgain: (track) => {
        const { blockedSongs, blockedArtists } = get();
        const why = blockReason(track, blockedSongs, blockedArtists);
        if (!why.song && !why.artists.length) return why;
        const gone = why.artists.map(artistKey);
        set(bumpBlocked(get, (log, now) => ({
          songs: why.song && track.id ? liftRows(log.songs, [track.id], now) : log.songs,
          artists: liftRows(log.artists, gone, now),
        })));
        return why;
      },
      /** Stored as the listener saw it; matched lowercased (see lib/blocked.ts). */
      blockArtist: (name) => {
        const display = name.trim();
        if (!display) return;
        const key = artistKey(display);
        if (get().blockedArtists.some((a) => artistKey(a) === key)) return;
        set(bumpBlocked(get, (log, now) => ({
          artists: blockRow(log.artists, { k: key, t: display }, now),
        })));
        leaveIfBlocked(get);
      },
      unblockArtist: (name) =>
        set(bumpBlocked(get, (log, now) => ({
          artists: liftRows(log.artists, [artistKey(name)], now),
        }))),
      clearBlocked: () =>
        set(bumpBlocked(get, (log, now) => ({
          songs: liftAll(log.songs, now),
          artists: liftAll(log.artists, now),
        }))),
      /**
       * THE ACCOUNT'S COPY, FOLDED IN. The more recent decision wins, so a
       * block made on the phone beats an older unblock here and this morning's
       * unblock beats last week's block — and a song that arrives blocked is
       * left behind immediately, exactly as if it had been blocked here.
       */
      mergeBlocked: (remote) => {
        let moved = false;
        set(bumpBlocked(get, (log) => {
          const folded = foldBlocked(log, remote);
          moved = folded.changed;
          return folded.log;
        }));
        if (moved) leaveIfBlocked(get);
        return moved;
      },

      toggleLikeSong: (track) => {
        const cur = get().songs;
        // Keyed like a play is — so the heart works on a catalogue song that
        // has no video id yet, instead of silently doing nothing.
        const id = songEntryKey(cur, track);
        if (!id) return false;
        const existing = cur[id];
        const nowLiked = (existing?.l ?? 0) <= 0; // liked only when currently positive
        const entry: SongEntry = {
          v: id,
          t: track.title || existing?.t || 'Unknown',
          a: track.artist ?? existing?.a,
          u: track.art ?? existing?.u,
          p: existing?.p,
          // Signed: +now to like, −now to unlike. The unlike is kept (not
          // cleared) so it can travel to the account and out-vote a stale like.
          l: nowLiked ? Date.now() : -Date.now(),
          // Preserve the history-removal tombstone — a like must NOT resurrect a
          // song the listener removed from history (like and history are
          // independent). Without this, liking a removed song un-removed it.
          ...(existing?.r ? { r: existing.r } : {}),
        };
        set({ songs: trimSongs({ ...cur, [id]: entry }) });
        return nowLiked;
      },

      mergeSongs: (remote) => {
        set({ songs: mergeSongMaps(get().songs, remote) });
      },

      removeFromHistory: (id) => {
        const cur = { ...get().songs };
        const e = cur[id];
        if (!e || e.p == null || e.p <= (e.r ?? 0)) return;
        // A tombstone (not a delete) so the removal syncs and out-votes a stale
        // play on another device; playing it again (a newer p) brings it back.
        cur[id] = { ...e, r: Date.now() };
        set({ songs: cur });
      },

      /**
       * Bringing a channel's playlists across.
       *
       * NOT `rememberList` in a loop, deliberately. That one exists for opening
       * a playlist: it stamps `playedAt` and adds one to `plays`, so importing
       * forty at once would claim you had just listened to all forty and shove
       * everything you actually play to the bottom of the library. This adds
       * what is missing and leaves anything already here completely alone —
       * including the name you typed and whether you pinned it.
       */
      importLists: (entries) => {
        const here = new Set(get().library.map((l) => l.list));
        const fresh = entries.filter((e) => !here.has(e.list));
        if (!fresh.length) return 0;

        /**
         * ONLY WHAT THERE IS ROOM FOR, and never at the expense of what is
         * already saved.
         *
         * The first version put the new ones first and sliced the result to
         * `LIBRARY_MAX`. Bringing across a channel with two hundred playlists
         * then filled the entire library with them and DELETED everything that
         * had been there — names people had typed, playlists they had pinned.
         * A connector that empties your library to make room for itself is
         * worse than one that stops early.
         */
        const room = Math.max(0, LIBRARY_MAX - here.size);
        const taking = fresh.slice(0, room);
        if (!taking.length) return 0;

        set({ library: [...taking, ...get().library] });
        // What actually landed, not what was offered — the caller says this
        // number out loud, and it said "200 playlists added" while keeping 60.
        return taking.length;
      },

      removeFromLibrary: (list) =>
        set({
          library: get().library.filter((l) => l.list !== list),
          // Tombstone the explicit delete so the next push removes it from the
          // account too — otherwise a pull merges it straight back.
          deletedLists: [...new Set([...get().deletedLists, list])],
        }),

      clearDeletedLists: (ids) => {
        const drop = new Set(ids);
        set({ deletedLists: get().deletedLists.filter((k) => !drop.has(k)) });
      },
    }),
    {
      name: 'mehfil.v1',
      // Rehydrated manually in <PlayerHost/> to keep SSR markup and the first
      // client render identical.
      skipHydration: true,
      storage: holdWritesUntilHydrated,
      /**
       * Opens the gate above. Runs on success AND on failure — a rehydrate that
       * threw still means the read has happened, and holding writes forever
       * after that would lose everything the session goes on to do.
       */
      onRehydrateStorage: () => () => {
        hydrated = true;
      },
      partialize: (s) => ({
        library: s.library,
        // Survives a reload so a delete made offline still propagates once the
        // next push runs.
        deletedLists: s.deletedLists,
        songs: s.songs,
        blockedSongs: s.blockedSongs,
        blockedArtists: s.blockedArtists,
        // The ledger behind those two: every decision with its signed
        // timestamp, which is what lets an unblock reach the account.
        blockedLog: s.blockedLog,
        volume: s.volume,
        muted: s.muted,
        shuffle: s.shuffle,
        repeat: s.repeat,
        rate: s.rate,
        crossfadeSeconds: s.crossfadeSeconds,
        canvasEnabled: s.canvasEnabled,
        videoSize: s.videoSize,
        textScale: s.textScale,
        // The onboarding taste + whether the wizard has been shown, so a fresh
        // home stays personalized across reloads and the wizard shows once.
        taste: s.taste,
        recentArtists: s.recentArtists,
        tasteSeen: s.tasteSeen,
        loginPromptSeen: s.loginPromptSeen,
        // videoMode is deliberately NOT persisted: a revisit would open in
        // theater mode on a cued video, which is YouTube's own play button and
        // branding rather than this player's front door.
        everPlayed: s.everPlayed,
        listId: s.listId,
        listTitle: s.listTitle,
        listArt: s.listArt,
        /**
         * THE QUEUE ITSELF, but only once it has stopped being any one
         * playlist.
         *
         * A `yt` queue is the embed's own copy of a link's contents and comes
         * back for free by reopening the link. A VIRTUAL one does not: merge
         * two playlists, reorder them, add a song, and there is no link that
         * describes what is on screen — so it survived until the first refresh
         * and then did not.
         *
         * Capped, because this is localStorage and everything else in it (the
         * library, the caches) has to fit alongside. A thousand tracks of ids
         * and titles is a few hundred kilobytes; past that the tail is dropped
         * rather than risking the write failing outright and losing the lot.
         */
        mode: s.mode,
        // `missing` is stripped: it marks a song that failed to resolve THIS
        // session — usually a weak-network blip, not a song that is gone. Kept,
        // it left songs permanently labelled "Could not find this song" across a
        // refresh even though they play fine. A fresh load retries every one.
        tracks:
          s.mode === 'virtual'
            ? s.tracks.slice(0, PERSIST_TRACK_MAX).map(({ missing, ...t }) => t)
            : [],
        // The imported list's Spotify link. `listId` only ever names a YouTube
        // playlist, so without this there was no way to tell that the ?sp= link
        // being opened was the one this browser had been playing — and an
        // imported list therefore always reopened at track 1.
        sourceUrl: s.sourceUrl,
        // Where you were. Without these, reopening restored the playlist but
        // always from track 1 at 0:00 — the one thing every real player gets
        // right.
        index: s.index,
        position: s.position,
      }),
    },
  ),
);

/**
 * YouTube IFrame Player glue.
 *
 * Playback is a hidden privacy-enhanced (youtube-nocookie) embed. The player
 * itself is the data source too — `getPlaylist()` returns every video id in a
 * loaded playlist and `getVideoData()` the current title/author — so there is
 * no API key, no quota and no stream extraction anywhere in this app.
 */

/** id of the off-screen div the embed replaces. */
export const MOUNT_ID = 'mehfil-player-mount';

let apiPromise: Promise<typeof YT> | null = null;

/** Loads (once) the IFrame API and resolves with the global `YT` namespace. */
export function loadIframeApi(): Promise<typeof YT> {
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<typeof YT>((resolve, reject) => {
    if (typeof window === 'undefined') return reject(new Error('server'));
    if (window.YT?.Player) return resolve(window.YT);

    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };

    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    // A FAILED LOAD MUST NOT BE REMEMBERED. The rejected promise used to stay
    // cached for the life of the page, so one dropped request for the script
    // (a mobile blip, a blocker that relented) left every later press of play
    // dead until a reload — reported 25 Nov: play pressed three times over
    // seven minutes, no player ever built. Forget it, drop the dead tag, and
    // the next press tries again. A script that never answers is a failure too.
    const fail = (why: string) => {
      apiPromise = null;
      tag.remove();
      reject(new Error(why));
    };
    tag.onerror = () => fail('Could not reach YouTube. Check the connection.');
    const slow = setTimeout(() => fail('YouTube took too long to answer.'), 15000);
    const done = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(slow);
      done?.();
    };
    document.head.appendChild(tag);
  });

  return apiPromise;
}

/**
 * The only shape a YouTube list id ever takes. Everything this module returns
 * goes through it — the id ends up in an iframe parameter, in the address bar
 * and in localStorage, so nothing that is not this may leave here.
 */
const LIST_ID = /^[A-Za-z0-9_-]{12,64}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * A WORD IS NOT AN ID.
 *
 * An id is characters from `[A-Za-z0-9_-]` and so is "Mockingbird" — eleven of
 * them, exactly a video id's length. Typing that in the box opened it as a
 * video: no such video, so the track became a nameless placeholder and the
 * play chain went looking for something else entirely, naming one song on
 * screen while another played. Every eleven-letter word did it, and a
 * twelve-letter one became a playlist id.
 *
 * A real id is random base64url: it nearly always carries a digit, a dash, an
 * underscore or capitals in the middle of it. All lower case, ALL CAPS and
 * Capitalised are how people spell words, not how YouTube spells ids. The id
 * that slips through this net is the rare one that reads exactly like a word,
 * and it is searched for instead — which finds the song anyway.
 *
 * Only for a BARE token somebody typed. An id lifted out of a real YouTube URL
 * is an id whatever it spells, and is not put through this.
 */
function looksLikeWord(raw: string): boolean {
  if (!/^[A-Za-z]+$/.test(raw)) return false;
  const lower = raw.toLowerCase();
  return (
    raw === lower ||
    raw === raw.toUpperCase() ||
    raw === raw[0].toUpperCase() + lower.slice(1)
  );
}

/** A bare token the listener typed, read as an id only if it is not a word. */
export function isBareVideoId(raw: string): boolean {
  return VIDEO_ID.test(raw) && !looksLikeWord(raw);
}

/** The same, for a bare playlist id (12–64 characters). */
export function isBareListId(raw: string): boolean {
  return LIST_ID.test(raw) && !VIDEO_ID.test(raw) && !looksLikeWord(raw);
}

/** Longer than any real link; anything past it is not a link we can use. */
const MAX_INPUT = 2048;

/**
 * YouTube Music browse ids are the playlist id with a `VL` prefix
 * (`music.youtube.com/playlist?list=VLPLxxxx`). The embed only understands the
 * bare id, so strip it.
 */
function normalizeListId(id: string): string {
  return /^VL[A-Za-z0-9_-]{12,}$/.test(id) ? id.slice(2) : id;
}

/** The hosts a YouTube playlist can actually come from. */
const YOUTUBE_HOST = /^((www|m|music)\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)$/;

/**
 * Single exit point, so a new branch cannot forget to validate.
 *
 * This matters more than it looks: `new URL()` follows the WHATWG spec and
 * silently STRIPS tabs and newlines while parsing, so a pasted string carrying
 * CRLF arrives here as one innocent-looking token. Returning a query parameter
 * unchecked let `?list=PL123456789012\r\nX-Evil: 1` through as a "playlist id".
 */
function asListId(value: string | null | undefined): string | null {
  if (!value) return null;
  const id = normalizeListId(value.trim());
  return LIST_ID.test(id) ? id : null;
}

/**
 * A playlist id, from a full URL, a share link, or a bare id. Handles
 * youtube.com, youtu.be, music.youtube.com (including `VL`-prefixed browse ids
 * and `OLAK5uy_` auto-generated album playlists) and m.youtube.com.
 */
export function parsePlaylistId(input: string): string | null {
  const raw = input.trim().slice(0, MAX_INPUT);
  if (!raw) return null;

  // A bare id, but never an 11-char video id — those are a different thing —
  // and never a word somebody typed (see looksLikeWord).
  if (isBareListId(raw)) return asListId(raw);

  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);

    /**
     * Only YouTube's own hosts. Without this the fallback below is wildly
     * greedy: it reads the last path segment of ANY url, so
     * `open.spotify.com/artist/1234567890abcdefghijkl` was accepted as the
     * YouTube playlist `1234567890abcdefghijkl` — the app would then sit
     * loading a list that cannot exist, instead of saying the link is wrong.
     */
    if (!YOUTUBE_HOST.test(url.hostname)) return null;

    const fromQuery = asListId(url.searchParams.get('list'));
    if (fromQuery) return fromQuery;
    // youtube.com/playlist/PLxxx and music.youtube.com/browse/VLPLxxx paths
    return asListId(url.pathname.split('/').filter(Boolean).pop());
  } catch {
    /* not a URL */
  }
  return null;
}

/**
 * Lists the embed will not play. `RD…` is a mix — the embed answers error 150
 * for those, so they are read and played as a queue of our own instead (see
 * `isMix` and `lib/ytmix.ts`); everything else here is genuinely closed:
 * `WL`/`LM`/`UL` are private to the account that owns them.
 *
 * Note `OLAK5uy_…` album playlists are NOT in here — those embed fine and are
 * what a YouTube Music album share link resolves to.
 */
export function isRadioList(listId: string): boolean {
  return /^(RD|UL|LM|WL)/.test(listId);
}

/** A Mix — generated around one video, and playable, unlike the rest of those. */
export function isMix(listId: string): boolean {
  return listId.startsWith('RD');
}

/**
 * The video a mix is built around.
 *
 * An auto-generated mix carries its seed in the id itself, which is what makes a
 * bare `list=RD…` link openable with nothing else: a plain auto-mix is
 * `RD` + the 11-char video id, and a "My Mix" is `RDMM` + the 11-char video id —
 * so the `MM` is optional. The curated ones (`RDCLAK5…`, `RDAMVM…`) do not carry
 * a bare seed, so those still need the `v=` from the link that was pasted.
 */
export function mixSeed(listId: string, fromUrl: string | null): string | null {
  if (fromUrl) return fromUrl;
  const seed = /^RD(?:MM)?([A-Za-z0-9_-]{11})$/.exec(listId);
  return seed ? seed[1] : null;
}

/** Video-only URLs are accepted too: we play them as a one-track list. */
export function parseVideoId(input: string): string | null {
  const raw = input.trim().slice(0, MAX_INPUT);
  if (isBareVideoId(raw)) return raw;

  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);

    // Anchored, not `.includes('youtu.be')` — that also matched
    // `youtu.be.evil.com`. Nothing is fetched from the host either way, but a
    // host check that accepts an attacker's domain is not a host check.
    if (/^(www\.)?youtu\.be$/.test(url.hostname)) {
      const id = url.pathname.slice(1);
      return VIDEO_ID.test(id) ? id : null;
    }

    // Path-based ids: a Short (`/shorts/<id>`), the embed/old watch paths
    // (`/embed/<id>`, `/v/<id>`) and a premiere (`/live/<id>`). YouTube hands
    // these out as readily as `/watch?v=` now — a Shorts link carried no `v=`,
    // so it was rejected as "not a link".
    const byPath = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/);
    if (byPath) return byPath[1];

    const v = url.searchParams.get('v')?.trim();
    return v && VIDEO_ID.test(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Why a link was rejected, in words that say what to do next.
 *
 * Only reached once both parsers have returned null, so every branch here is a
 * failure — the job is to be specific about which one. "That does not look like
 * a link" for a Spotify URL, or for a video link the user thought was a
 * playlist, is the kind of message that makes people think the app is broken.
 */
export function explainBadLink(input: string): string {
  const raw = input.trim();

  if (!raw) return 'Paste a playlist link to start.';
  if (raw.length > MAX_INPUT) return 'That is too long to be a link.';

  let url: URL | null = null;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    /* handled below */
  }

  // Not a URL at all, and not a bare id either.
  if (!url || !url.hostname.includes('.')) {
    return 'That does not look like a link. Copy your playlist link from YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer, then paste it here.';
  }

  const host = url.hostname.replace(/^www\./, '');

  if (/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(host)) {
    // Right site, wrong page: a channel, a Shorts feed, search results, /feed/…
    return 'That is a YouTube link, but there is no playlist or video in it. Open the playlist itself, then copy the link.';
  }

  /**
   * The right service, the wrong page — an artist, a profile, a search. Named
   * one by one rather than lumped together, because "that link is wrong" for a
   * link to a site we DO support is the message that makes people give up.
   *
   * Kept in step with `parseSource` in `lib/importList.ts`: anything listed
   * here reached this function only because the id in it did not parse.
   */
  const known = Object.entries({
    'spotify.com': 'Spotify',
    'music.apple.com': 'Apple Music',
    'jiosaavn.com': 'JioSaavn',
    'gaana.com': 'Gaana',
    'deezer.com': 'Deezer',
  }).find(([domain]) => host === domain || host.endsWith(`.${domain}`));
  if (known) {
    return `That is a ${known[1]} link, but not to a playlist, album or song. Open the playlist itself, tap Share, then Copy link.`;
  }

  if (/(^|\.)(soundcloud\.com|wynk\.in|music\.amazon\.[a-z.]+|tidal\.com)$/.test(host)) {
    return `Mehfil cannot open links from ${host} yet — they do not publish their playlists in a way anything but their own app can read. Try YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer.`;
  }

  return `There is nothing to play at ${host}. Try a link from YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer.`;
}

export const PLAYER_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

/** The embed truncates long playlists; surfaced in the UI so counts aren't a lie. */
export const EMBED_TRACK_LIMIT = 200;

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
    tag.onerror = () => reject(new Error('Could not reach YouTube. Check the connection.'));
    document.head.appendChild(tag);
  });

  return apiPromise;
}

/**
 * YouTube Music browse ids are the playlist id with a `VL` prefix
 * (`music.youtube.com/playlist?list=VLPLxxxx`). The embed only understands the
 * bare id, so strip it.
 */
function normalizeListId(id: string): string {
  return /^VL[A-Za-z0-9_-]{12,}$/.test(id) ? id.slice(2) : id;
}

/**
 * A playlist id, from a full URL, a share link, or a bare id. Handles
 * youtube.com, youtu.be, music.youtube.com (including `VL`-prefixed browse ids
 * and `OLAK5uy_` auto-generated album playlists) and m.youtube.com.
 */
export function parsePlaylistId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  if (/^[A-Za-z0-9_-]{12,64}$/.test(raw) && !/^[A-Za-z0-9_-]{11}$/.test(raw)) {
    return normalizeListId(raw);
  }

  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const list = url.searchParams.get('list');
    if (list) return normalizeListId(list);
    // youtube.com/playlist/PLxxx and music.youtube.com/browse/VLPLxxx paths
    const tail = url.pathname.split('/').filter(Boolean).pop();
    if (tail && /^[A-Za-z0-9_-]{12,64}$/.test(tail)) return normalizeListId(tail);
  } catch {
    /* not a URL */
  }
  return null;
}

/**
 * Mixes and radio lists (`RD…`, YouTube Music's `RDAMPL…`/`RDCLAK…`) are
 * generated per-session and the embed refuses most of them; `WL`/`LM` are the
 * private Watch Later / Liked Videos lists. Worth telling the user before they
 * stare at a dead player.
 *
 * Note `OLAK5uy_…` album playlists are NOT in here — those embed fine and are
 * what a YouTube Music album share link resolves to.
 */
export function isRadioList(listId: string): boolean {
  return /^(RD|UL|LM|WL)/.test(listId);
}

/** Video-only URLs are accepted too: we play them as a one-track list. */
export function parseVideoId(input: string): string | null {
  const raw = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.slice(1);
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = url.searchParams.get('v');
    return v && /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null;
  } catch {
    return null;
  }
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

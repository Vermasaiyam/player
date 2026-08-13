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

/** A playlist id, from a full URL, a share link, or a bare id. */
export function parsePlaylistId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  if (/^[A-Za-z0-9_-]{12,64}$/.test(raw) && !/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;

  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const list = url.searchParams.get('list');
    if (list) return list;
    // youtube.com/playlist/PLxxx style paths
    const tail = url.pathname.split('/').filter(Boolean).pop();
    if (tail && /^[A-Za-z0-9_-]{12,64}$/.test(tail)) return tail;
  } catch {
    /* not a URL */
  }
  return null;
}

/**
 * Mixes and radio lists (`RD…`) are generated per-session and the embed refuses
 * most of them — worth telling the user before they stare at a dead player.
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

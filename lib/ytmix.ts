/**
 * Reading a YouTube Mix.
 *
 * A mix (`list=RD…`) is not a playlist. It is generated around one seed video,
 * it has no playlist page of its own, and the embed refuses it outright —
 * loading one returns error 150, which is why mixes used to be turned away at
 * the door with "try one of your own playlists".
 *
 * So the mix's queue is read here and played as an ordinary virtual queue, the
 * same way an imported Spotify list is: we own the running order and advance it
 * ourselves. The listener gets the mix; the embed never has to know.
 *
 * The source is YouTube's own internal endpoint, the one their web player
 * calls. It needs no key and no account, but it is not a supported API and can
 * change without notice — an empty result is treated as "could not read it"
 * rather than "the mix is empty".
 *
 * Server-only: no CORS.
 */

import { singleflight } from '@/lib/singleflight';
import { findMix, parseListData, type ListedTrack } from '@/lib/ytlistParse';

const ENDPOINT = 'https://www.youtube.com/youtubei/v1/next?prettyPrint=false';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export type Mix = { title: string; tracks: ListedTrack[] };

export function fetchYouTubeMix(listId: string, videoId: string): Promise<Mix> {
  return singleflight(`ytmix:${listId}:${videoId}`, () => read(listId, videoId));
}

const EMPTY: Mix = { title: '', tracks: [] };

async function read(listId: string, videoId: string): Promise<Mix> {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({
        context: {
          client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'en', gl: 'US' },
        },
        videoId,
        playlistId: listId,
      }),
      // A mix is regenerated per seed rather than per person while logged out,
      // so the same seed gives the same queue for a good while.
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return EMPTY;

    /**
     * ONLY the mix's own subtree, never the whole response.
     *
     * A watch response also carries the recommendations rail, and those are
     * videos in the same renderer shapes. Walking the lot produced a 44-song
     * queue of whatever YouTube felt like suggesting, with the actual mix
     * buried in it — plausible enough on screen to be missed. Measured against
     * a real mix: 25 songs in the panel, 44 after a naive walk.
     */
    const panel = findMix(await res.json(), 0);
    if (!panel) return EMPTY;

    return { title: typeof panel.title === 'string' ? panel.title : '', tracks: parseListData(panel.contents) };
  } catch {
    return EMPTY;
  }
}

/**
 * Reading a YouTube playlist's contents without an API key.
 *
 * The embed can only tell us what is in a playlist by LOADING it, which means
 * throwing away whatever is playing — and it stops at 200 songs whatever the
 * playlist actually holds. So the playlist page is read directly instead, the
 * same way `lib/resolve.ts` reads the search page, and the rest of a long list
 * is asked for one continuation at a time.
 *
 * Server-only: the playlist page cannot be fetched from a browser (no CORS).
 */

import { singleflight } from '@/lib/singleflight';
import { parseListData, parseListPageData, findContinuation, type ListedTrack } from '@/lib/ytlistParse';

export type { ListedTrack };

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** YouTube's own internal endpoint, the one their web player calls for page 2. */
const BROWSE = 'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false';

/**
 * A page is a hundred songs, so this is the ceiling in requests rather than in
 * songs: enough for five thousand, and a hard stop if YouTube ever hands back a
 * token that points at itself.
 */
const MAX_PAGES = 50;

export function fetchYouTubeList(listId: string, limit = 200): Promise<ListedTrack[]> {
  return singleflight(`ytlist:${listId}:${limit}`, () => read(listId, limit));
}

async function read(listId: string, limit: number): Promise<ListedTrack[]> {
  let html: string;
  try {
    const res = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    html = await res.text();
  } catch {
    return [];
  }

  const first = parseListPageData(html);
  if (!first) return [];

  const tracks = first.tracks;
  const seen = new Set(tracks.map((t) => t.id));
  let token = first.continuation;

  /**
   * Each continuation is a round trip of about a megabyte, so they are fetched
   * ONLY while the caller still wants more. A listener who asked for the first
   * hundred pays for one request; someone opening a two-thousand-song playlist
   * pays for twenty, once, and the CDN answers everybody after them.
   */
  for (let page = 1; token && tracks.length < limit && page < MAX_PAGES; page += 1) {
    const next: unknown = await browse(token);
    if (!next) break;

    const more = parseListData(next);
    // No new ids means the token is looping, which is a shape change rather
    // than a long playlist. Stopping is the only safe answer.
    const fresh = more.filter((t) => !seen.has(t.id));
    if (!fresh.length) break;
    for (const t of fresh) seen.add(t.id);
    tracks.push(...fresh);

    token = findContinuation(next);
  }

  return tracks.slice(0, limit);
}

/**
 * YouTube's own continuation endpoint, the one their web player calls for page
 * 2 of anything. Exported because reading a channel's playlists pages the same
 * way — one token at a time — and a second copy of this would be a second
 * client version to keep in step.
 */
export async function browse(continuation: string): Promise<unknown> {
  try {
    const res = await fetch(BROWSE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({
        context: {
          client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'en', gl: 'US' },
        },
        continuation,
      }),
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

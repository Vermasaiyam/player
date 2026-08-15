/**
 * Reading a YouTube playlist's contents without an API key.
 *
 * The embed can only tell us what is in a playlist by LOADING it, which means
 * throwing away whatever is playing. That is fine when the playlist is what you
 * asked for, and useless when you want to add one to the queue you are already
 * listening to — so the playlist page is read directly instead, the same way
 * `lib/resolve.ts` reads the search page.
 *
 * Server-only: the playlist page cannot be fetched from a browser (no CORS).
 */

import { singleflight } from '@/lib/singleflight';
import { parseListPage, type ListedTrack } from '@/lib/ytlistParse';

export type { ListedTrack };

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function fetchYouTubeList(listId: string): Promise<ListedTrack[]> {
  return singleflight(`ytlist:${listId}`, () => read(listId));
}

async function read(listId: string): Promise<ListedTrack[]> {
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

  return parseListPage(html);
}

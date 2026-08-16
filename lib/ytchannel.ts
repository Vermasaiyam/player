/**
 * Every playlist on a YouTube channel, without an API key.
 *
 * This is the connector: paste your channel link and the playlists you have
 * made come across into your library. It reads the public channel page the same
 * way `lib/ytlist.ts` reads a playlist page.
 *
 * WHAT THIS CANNOT DO, and why there is no OAuth here. Liked Songs (`LM`) and
 * anything private belong to the signed-in account and are not on the page at
 * all — reaching them needs Google's `youtube.readonly` scope, which is a
 * SENSITIVE scope: a public app has to pass Google's verification (privacy
 * policy, verified homepage, demo video, a review measured in weeks) before
 * anybody but hand-added test users can use it. So this covers the public half
 * honestly and says so, rather than half-shipping a connector that works for
 * one account.
 *
 * Server-only: the channel page cannot be fetched from a browser (no CORS).
 */

import { singleflight } from '@/lib/singleflight';
import { browse } from '@/lib/ytlist';
import {
  parseChannelData,
  parseChannelPage,
  type ChannelPage,
  type ChannelPlaylist,
} from '@/lib/ytchannelParse';

export type { ChannelPlaylist };

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * A page is thirty playlists, so this is a ceiling in REQUESTS: enough for a
 * label with hundreds, and a hard stop if YouTube ever hands back a token that
 * points at itself.
 */
const MAX_PAGES = 12;

export function fetchChannelPlaylists(path: string, limit = 200): Promise<ChannelPage | null> {
  return singleflight(`ytchannel:${path}:${limit}`, () => read(path, limit));
}

async function read(path: string, limit: number): Promise<ChannelPage | null> {
  let html: string;
  try {
    const res = await fetch(`https://www.youtube.com/${path}/playlists`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    html = await res.text();
  } catch {
    return null;
  }

  const first = parseChannelPage(html);
  if (!first) return null;

  const playlists = first.playlists.slice();
  const seen = new Set(playlists.map((p) => p.list));
  let token = first.continuation;

  for (let page = 1; token && playlists.length < limit && page < MAX_PAGES; page += 1) {
    const next: unknown = await browse(token);
    if (!next) break;

    const more = parseChannelData(next);
    // No new ids means the token is looping — a shape change rather than a long
    // channel. Stopping is the only safe answer.
    const fresh = more.playlists.filter((p) => !seen.has(p.list));
    if (!fresh.length) break;
    for (const p of fresh) seen.add(p.list);
    playlists.push(...fresh);

    token = more.continuation;
  }

  return {
    channel: first.channel,
    playlists: playlists.slice(0, limit),
    // Told honestly, so the UI can say "there are more" rather than implying
    // this is everything.
    continuation: playlists.length > limit ? 'more' : null,
  };
}

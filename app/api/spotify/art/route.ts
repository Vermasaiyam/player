import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { singleflight } from '@/lib/singleflight';

/**
 * Cover art for individual Spotify tracks.
 *
 * The embed payload a playlist arrives in carries one picture for the whole
 * list and none for the songs in it, which left every row in the queue wearing
 * the same mosaic. Spotify's public oEmbed endpoint does give a per-track cover,
 * one call at a time — so this batches them, coalesces duplicates, and lets the
 * CDN hold the answers for a day. No account, no key, no token.
 *
 * Nothing here is on the critical path: a failed lookup returns no entry and the
 * playlist cover stays as the fallback.
 */

export const runtime = 'nodejs';

/** Bounded so one request cannot fan out into an unbounded burst upstream. */
const MAX_IDS = 20;
const ID = /^[A-Za-z0-9]{22}$/;

async function coverFor(id: string): Promise<string | null> {
  return singleflight(`spotify:art:${id}`, async () => {
    try {
      const res = await fetch(
        `https://open.spotify.com/oembed?url=https://open.spotify.com/track/${id}`,
        {
          headers: { Accept: 'application/json' },
          next: { revalidate: 86_400 },
          signal: AbortSignal.timeout(6000),
        },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { thumbnail_url?: unknown };
      const url = typeof data.thumbnail_url === 'string' ? data.thumbnail_url : null;
      // Only ever hand back a Spotify image host — the CSP would refuse anything
      // else anyway, and echoing an arbitrary upstream URL is not worth doing.
      if (!url || !/^https:\/\/[a-z0-9-]+\.(scdn\.co|spotifycdn\.com)\//.test(url)) return null;
      return url;
    } catch {
      return null;
    }
  });
}

export const GET = withEncryptedResponse(async (request: Request) => {
  const raw = new URL(request.url).searchParams.get('ids') ?? '';
  const ids = [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => ID.test(s)))].slice(
    0,
    MAX_IDS,
  );

  if (!ids.length) {
    return NextResponse.json({ art: {} }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const found = await Promise.all(ids.map(async (id) => [id, await coverFor(id)] as const));
  const art: Record<string, string> = {};
  for (const [id, url] of found) if (url) art[id] = url;

  return NextResponse.json(
    { art },
    { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } },
  );
});

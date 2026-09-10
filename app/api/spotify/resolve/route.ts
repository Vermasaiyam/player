import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { singleflight } from '@/lib/singleflight';

/**
 * Expand a `spotify.link/xxxxx` short link to its real open.spotify.com URL.
 *
 * The Spotify MOBILE share sheet emits `https://spotify.link/<id>` by default —
 * which matches none of our parsers, so a link copied from the phone app used to
 * fail outright. This follows the redirect server-side (the browser can't, CORS)
 * and hands back the canonical URL, which the client then re-parses like any
 * other Spotify link (playlist / album / track / artist). Only ever returns an
 * open.spotify.com URL — never an arbitrary redirect target.
 */

export const runtime = 'nodejs';

const SHORT = /^https:\/\/spotify\.link\/[A-Za-z0-9]+$/;
const CANON = /https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:playlist|album|track|artist)\/[A-Za-z0-9]+/;

async function expand(short: string): Promise<string | null> {
  return singleflight(`spotify:resolve:${short}`, async () => {
    try {
      const res = await fetch(short, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' },
        signal: AbortSignal.timeout(6000),
        next: { revalidate: 86_400 },
      });
      // The redirect usually lands straight on open.spotify.com …
      if (/^https:\/\/open\.spotify\.com\//.test(res.url)) return res.url;
      // … but spotify.link sometimes serves an interstitial whose HTML carries
      // the canonical URL — pull the first open.spotify.com entity link out.
      if (res.ok) {
        const html = (await res.text()).slice(0, 200_000);
        const m = html.match(CANON);
        if (m) return m[0];
      }
      return null;
    } catch {
      return null;
    }
  });
}

export const GET = withEncryptedResponse(async (request: Request) => {
  const u = (new URL(request.url).searchParams.get('u') ?? '').trim();
  if (!SHORT.test(u)) {
    return NextResponse.json({ url: null }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const url = await expand(u);
  return NextResponse.json(
    { url },
    {
      headers: {
        'Cache-Control': url
          ? 'public, s-maxage=86400, stale-while-revalidate=604800'
          : 'no-store',
      },
    },
  );
});
